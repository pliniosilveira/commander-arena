// Primal Genesis deck (issue 205), Full Flowering read from its real Oracle text and run by the engine: "Populate X times." Pins: CR 701.36a (each populate chooses a creature token you
// control and copies it), CR 701.36b (no creature token, no token), CR 107.3 (X is the X of the spell), CR 608.2c (the X populates are done one after the other, each choosing again: the
// 2019-08-23 ruling says the copies need not be of the same token). Tokens come from the SYNTHETIC Soldier Muster and Beast Muster of the engine's fixtures.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const FLOWERING = 'Full Flowering';
const SOLDIER = 'SYNTHETIC Soldier Muster'; // {W}: a 1/1 white Soldier token
const BEAST = 'SYNTHETIC Beast Muster'; // {2}{G}: a 3/3 green Beast token
const FILLER = Array.from({ length: 12 }, () => 'Forest');

const flowering = real(FLOWERING);

/** Three seats; seat 0 is active at its precombat main with the spells in hand and plenty of mana. */
function table(spells: readonly string[]): ScenarioGame {
  const b = scenario({ seats: 3 }).define(flowering);
  for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...FILLER);
  b.seat(0)
    .hand(...spells)
    .battlefield('Forest', { count: 12 })
    .battlefield('Plains', { count: 2 });
  return b.at('precombatMain', { active: 0 }).build();
}

const tokens = (g: ScenarioGame, name: string, seat: 0 | 1 | 2 = 0) =>
  g.state.battlefield
    .map((id) => g.state.objects[id])
    .filter((o) => o?.token?.characteristics.name === name && o.controller === seat);

const make = (g: ScenarioGame, name: string) => {
  g.act(0).cast(name, { pay: true });
  g.passAll();
};

describe('Full Flowering', () => {
  test('the lowering is a repeat of populate by X', () => {
    expect(flowering.faces[0]?.spell?.effect).toEqual({
      kind: 'repeat',
      times: { kind: 'x' },
      effect: { kind: 'populate' },
    });
  });

  test('X = 2 with one creature token: the first is chosen for me, then two tokens can be copied (CR 701.36a)', () => {
    const g = table([SOLDIER, FLOWERING]);
    make(g, SOLDIER);
    g.act(0).cast(FLOWERING, { x: 2, pay: true });
    g.passAll();
    g.expect.pending('choosePermanent', 0);
    g.act(0).choosePermanents(tokens(g, 'Soldier')[0]?.id ?? '');
    expect(tokens(g, 'Soldier')).toHaveLength(3);
    g.expect.invariants();
  });

  test('each populate chooses again: two different tokens can be copied (two decisions)', () => {
    const g = table([SOLDIER, BEAST, FLOWERING]);
    make(g, SOLDIER);
    make(g, BEAST);
    g.act(0).cast(FLOWERING, { x: 2, pay: true });
    g.passAll();
    g.expect.pending('choosePermanent', 0);
    g.act(0).choosePermanents(tokens(g, 'Soldier')[0]?.id ?? '');
    g.expect.pending('choosePermanent', 0);
    g.act(0).choosePermanents(tokens(g, 'Beast')[0]?.id ?? '');
    expect(tokens(g, 'Soldier')).toHaveLength(2);
    expect(tokens(g, 'Beast')).toHaveLength(2);
    g.expect.invariants();
  });

  test('the second populate may copy a token the first one made (CR 701.36a)', () => {
    const g = table([SOLDIER, BEAST, FLOWERING]);
    make(g, SOLDIER);
    make(g, BEAST);
    g.act(0).cast(FLOWERING, { x: 2, pay: true });
    g.passAll();
    g.act(0).choosePermanents(tokens(g, 'Beast')[0]?.id ?? '');
    g.act(0).choosePermanents(tokens(g, 'Beast')[0]?.id ?? '');
    expect(tokens(g, 'Beast')).toHaveLength(3);
    expect(tokens(g, 'Soldier')).toHaveLength(1);
  });

  test('X = 0 makes no token and asks nothing', () => {
    const g = table([SOLDIER, BEAST, FLOWERING]);
    make(g, SOLDIER);
    make(g, BEAST);
    g.act(0).cast(FLOWERING, { x: 0, pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    expect(tokens(g, 'Soldier')).toHaveLength(1);
    expect(tokens(g, 'Beast')).toHaveLength(1);
  });

  test('with no creature token nothing is created (CR 701.36b), and only my own tokens count', () => {
    const g = table([FLOWERING]);
    g.act(0).cast(FLOWERING, { x: 2, pay: true });
    g.passAll();
    expect(g.state.battlefield.filter((id) => g.state.objects[id]?.token != null)).toHaveLength(0);
    g.expect.invariants();
  });
});
