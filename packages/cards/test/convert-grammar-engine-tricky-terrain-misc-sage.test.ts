// The Tricky Terrain deck (issue 117), miscellaneous group, Sage of the Maze: "{T}: Until end of turn, target land you control becomes an X/X Citizen creature with haste in addition to
// its other types, where X is twice the number of Gates you control. Activate only as a sorcery." Read from the real card of the golden corpus, with SYNTHETIC Gates, and played
// through applyAction (CR 611.2a, 613.1d, 613.1f, 613.4b, 205.1b, 107.3c, 602.5d, 115.1).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const SAGE = real('Sage of the Maze');
const GATE = parsed('SYNTHETIC Misc Gate', 'Land — Gate', '');
const ABILITY = SAGE.faces[0]?.abilities.findIndex((a) => a.kind === 'activated') ?? -1;
const FILLER = Array.from({ length: 40 }, () => 'Island');

const game = (gates: number, phase: 'precombatMain' | 'upkeep' = 'precombatMain') => {
  const b = scenario()
    .define(SAGE)
    .define(GATE)
    .seat(0)
    .library(...FILLER)
    .battlefield(SAGE.name, { label: 'sage' })
    .battlefield('Forest', { label: 'forest' });
  for (let i = 0; i < gates; i += 1) b.battlefield(GATE.name, { label: `gate${i}` });
  return b
    .seat(1)
    .library(...FILLER)
    .battlefield('Mountain', { label: 'theirs' })
    .at(phase, { active: 0 })
    .build();
};

describe('Sage of the Maze', () => {
  test('the target land becomes an X/X Citizen creature with haste, X twice the Gates (CR 613.4b)', () => {
    const g = game(2);
    g.act(0).activate('sage', { ability: ABILITY, targets: ['forest'] });
    g.passAll();
    g.expect.derived('forest', { types: ['land', 'creature'], subtypes: ['Forest', 'Citizen'] });
    g.expect.derived('forest', { keywords: ['haste'] });
    g.expect.pt('forest', 4, 4);
    g.expect.invariants();
  });

  test('a Gate that is the target counts itself among the Gates and keeps its types', () => {
    const g = game(1);
    g.act(0).activate('sage', { ability: ABILITY, targets: ['gate0'] });
    g.passAll();
    g.expect.derived('gate0', { types: ['land', 'creature'], subtypes: ['Gate', 'Citizen'] });
    g.expect.pt('gate0', 2, 2);
  });

  test('with no Gates X is 0: the land is a 0/0 creature and is put into the graveyard (CR 704.5f)', () => {
    const g = game(0);
    g.act(0).activate('sage', { ability: ABILITY, targets: ['forest'] });
    g.passAll();
    g.expect.zone('Forest', 'graveyard');
  });

  test('only a land you control can be the target', () => {
    const g = game(1);
    expect(() => g.act(0).activate('sage', { ability: ABILITY, targets: ['theirs'] })).toThrow();
  });

  test('it is activated only as a sorcery (CR 602.5d)', () => {
    const g = game(1, 'upkeep');
    expect(() => g.act(0).activate('sage', { ability: ABILITY, targets: ['forest'] })).toThrow();
  });

  test('the effect ends at the cleanup step', () => {
    const g = game(1);
    g.act(0).activate('sage', { ability: ABILITY, targets: ['forest'] });
    g.passAll();
    g.expect.derived('forest', { types: ['land', 'creature'] });
    g.advanceTo('cleanup');
    g.expect.derived('forest', { types: ['land'] });
  });
});
