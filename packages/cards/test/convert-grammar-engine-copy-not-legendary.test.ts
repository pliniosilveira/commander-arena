// "{2}{R}, {T}, Sacrifice an artifact: Create a token that's a copy of another target creature you control, except it isn't legendary. It gains haste. Sacrifice it at the beginning of the
// next end step." read through the grammar and played through applyAction (Tempestra, Dame of Games; CR 707.2, 707.9b, 205.4a, 111.4, 603.7c, 701.21a, 602.2). SYNTHETIC cards only: the
// wording is that of the real card with the name replaced by ~.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = Array.from({ length: 12 }, () => 'Mountain');

describe('"... create a token that is a copy of another target creature you control, except it is not legendary. It gains haste. Sacrifice it at the beginning of the next end step."', () => {
  const dame = parsed(
    'SYNTHETIC Parsed Dame',
    'Legendary Creature — Human Wizard',
    "{2}{R}, {T}, Sacrifice an artifact: Create a token that's a copy of another target creature you control, except it isn't legendary. It gains haste. Sacrifice it at the beginning of the next end step.",
    { manaCost: '{3}{R}', power: '2', toughness: '2', colors: ['R'] },
  );
  const hero = parsed('SYNTHETIC Parsed Hero', 'Legendary Creature — Human Knight', 'Vigilance', {
    manaCost: '{2}{W}',
    power: '3',
    toughness: '3',
    colors: ['W'],
  });
  const trinket = parsed('SYNTHETIC Parsed Trinket', 'Artifact', '', { manaCost: '{1}' });

  function ready() {
    const g = scenario({ seats: 3 })
      .define(dame)
      .define(hero)
      .define(trinket)
      .seat(0)
      .library(...FILLER)
      .battlefield(dame.name, hero.name, trinket.name, 'Mountain', 'Mountain', 'Mountain')
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate(dame.name, { targets: [hero.name], pay: true });
    return g;
  }
  const heroes = (g: ReturnType<typeof ready>) =>
    g.find({ name: hero.name, zone: 'battlefield', seat: 0 });

  test('the artifact is sacrificed as a cost and the Dame taps', () => {
    const g = ready();
    g.expect.zone(trinket.name, 'graveyard');
    g.expect.tapped(dame.name, true);
  });

  test('a non-legendary copy with haste is made, and the original stays legendary', () => {
    const g = ready();
    g.passAll();
    expect(heroes(g)).toHaveLength(2);
    g.expect.derived(
      { name: hero.name, zone: 'battlefield', seat: 0, nth: 0 },
      { supertypes: ['legendary'] },
    );
    g.expect.derived(
      { name: hero.name, zone: 'battlefield', seat: 0, nth: 1 },
      { supertypes: [], keywords: ['vigilance', 'haste'] },
    );
    g.expect.invariants();
  });

  test('the token is sacrificed at the beginning of the next end step', () => {
    const g = ready();
    g.passAll();
    expect(heroes(g)).toHaveLength(2);
    g.advanceTo('end');
    g.passAll();
    expect(heroes(g)).toHaveLength(1);
    g.expect.invariants();
  });
});
