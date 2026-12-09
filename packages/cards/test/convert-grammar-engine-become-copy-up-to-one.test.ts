// "At the beginning of combat on your turn, ~ becomes a copy of up to one other target creature you control, except her name is ~ and she has this ability. Then put a +1/+1 counter on
// her." read through the grammar and played through applyAction (Irma, Part-Time Mutant; CR 707.2, 707.9a, 707.9b, 613.2a, 115.1). SYNTHETIC cards only: the wording is that of the real
// card with the name replaced by ~.
import { scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = Array.from({ length: 12 }, () => 'Mountain');

describe('"~ becomes a copy of up to one other target creature you control, except her name is ~ and she has this ability."', () => {
  const mutant = parsed(
    'SYNTHETIC Parsed Mutant',
    'Creature — Mutant',
    'At the beginning of combat on your turn, ~ becomes a copy of up to one other target creature you control, except her name is ~ and she has this ability. Then put a +1/+1 counter on her.',
    { manaCost: '{1}{G}', power: '1', toughness: '1', colors: ['G'] },
  );
  const raptor = parsed('SYNTHETIC Parsed Raptor', 'Creature — Dinosaur', 'Flying', {
    manaCost: '{3}{G}',
    power: '4',
    toughness: '3',
    colors: ['G'],
  });

  test('with a target: a 5/4 flying Dinosaur that keeps its name (copy, then a +1/+1 counter)', () => {
    const g = scenario()
      .define(mutant)
      .define(raptor)
      .seat(0)
      .library(...FILLER)
      .battlefield(mutant.name, raptor.name)
      .seat(1)
      .library(...FILLER)
      .build();
    g.advanceTo('beginningOfCombat', { attack: false });
    g.act(0).chooseTargets(raptor.name);
    g.passAll();
    g.expect.pt(mutant.name, 5, 4);
    g.expect.derived(mutant.name, { keywords: ['flying'], subtypes: ['Dinosaur'] });
    g.expect.invariants();
  });

  test('with no other creature: nothing is copied and the counter is still put', () => {
    const g = scenario()
      .define(mutant)
      .seat(0)
      .library(...FILLER)
      .battlefield(mutant.name)
      .seat(1)
      .library(...FILLER)
      .build();
    g.advanceTo('beginningOfCombat', { attack: false });
    g.passAll();
    g.expect.pt(mutant.name, 2, 2);
    g.expect.invariants();
  });
});
