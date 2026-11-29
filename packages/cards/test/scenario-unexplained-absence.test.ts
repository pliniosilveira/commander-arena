// Unexplained Absence (a gap group of the Disguise deck), read from the golden corpus through the grammar and played with the scenario DSL on three seats.
// Pins: CR 115.1 and 601.2c ("for each player, exile up to one target nonland permanent that player controls": at most one target of each player, the
// controller included, nobody has to be chosen, a land is not legal), CR 701.13 (exile) and CR 701.58a (the controller of each exiled permanent cloaks the
// top card of their own library: a face-down 2/2 with ward {2}), CR 608.2h (the controller is read from last-known information).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const ABSENCE = real('Unexplained Absence');
const BEARS = 'Grizzly Bears';
const LANDS = (n: number) => Array.from({ length: n }, () => 'Plains');

const build = () =>
  scenario({ seats: 3 })
    .define(ABSENCE)
    .seat(0)
    .hand(ABSENCE.name)
    .battlefield('Plains', 'Plains', 'Plains', 'Plains')
    .library(...LANDS(3))
    .battlefield(BEARS, { label: 'mine' })
    .seat(1)
    .library(BEARS, ...LANDS(3))
    .battlefield(BEARS, { label: 'theirs' })
    .battlefield('Mountain', { label: 'land' })
    .seat(2)
    .library(BEARS, ...LANDS(3))
    .battlefield(BEARS, { label: 'third' })
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

const cloaked = (g: ReturnType<typeof build>, seat: number) =>
  Object.values(g.state.objects).filter(
    (o) => o.zone === 'battlefield' && o.faceDown?.by === 'cloak' && o.controller === seat,
  );

describe('Unexplained Absence', () => {
  test('exiles one permanent of each player and each controller cloaks the top of their own library', () => {
    const g = build();
    g.act(0).cast(ABSENCE.name, { targets: ['mine', 'theirs', 'third'], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    g.expect.zone(BEARS, 'exile', { seat: 2 });
    for (const seat of [0, 1, 2]) {
      expect(cloaked(g, seat)).toHaveLength(1);
    }
    g.expect.librarySize(0, 2);
    g.expect.librarySize(1, 3);
    g.expect.librarySize(2, 3);
    g.expect.invariants();
  });

  test('a player with nothing chosen cloaks nothing: nobody has to be targeted', () => {
    const g = build();
    g.act(0).cast(ABSENCE.name, { targets: ['theirs'], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    expect(cloaked(g, 0)).toHaveLength(0);
    expect(cloaked(g, 1)).toHaveLength(1);
    expect(cloaked(g, 2)).toHaveLength(0);
    g.expect.librarySize(2, 4);
  });

  test('two targets controlled by the same player are not allowed, and a land is not a legal target', () => {
    const g = build();
    expect(() => g.act(0).cast(ABSENCE.name, { targets: ['theirs', 'land'], pay: true })).toThrow();
    const h = build();
    expect(() => h.act(0).cast(ABSENCE.name, { targets: ['land'], pay: true })).toThrow();
  });
});
