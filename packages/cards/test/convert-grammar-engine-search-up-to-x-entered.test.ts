// "When ~ enters, search your library for up to X basic land cards, put them onto the battlefield tapped, then shuffle." (the Sporocyst wording; CR 107.3m, 701.23): the X is the
// X of the spell the permanent came from. SYNTHETIC card, imported through the grammar and played through applyAction.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const HATCHER = parsed(
  'SYNTHETIC Parsed Spore Hatcher',
  'Creature — Fungus',
  'Defender\nWhen ~ enters, search your library for up to X basic land cards, put them onto the battlefield tapped, then shuffle.',
  { manaCost: '{X}{X}{G}', colors: ['G'], power: '0', toughness: '4' },
);

describe('a search for up to X on entering reads the X of the spell (CR 107.3m)', () => {
  const game = () =>
    scenario()
      .seat(0)
      .life(20)
      .define(HATCHER)
      .hand(HATCHER.name)
      .battlefield('Forest', { count: 5 })
      .library('Forest', 'Forest', 'Forest', 'Forest', 'Plains')
      .seat(1)
      .life(20)
      .library('Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .at('precombatMain', { active: 0 })
      .build();

  test('X = 2: up to two basic lands, tapped', () => {
    const g = game();
    g.act(0).cast(HATCHER.name, { x: 2, pay: true });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('expected a search');
    expect(d.max).toBe(2);
    g.act(0).chooseCards(
      { name: 'Forest', zone: 'library', seat: 0, nth: 0 },
      { name: 'Plains', zone: 'library', seat: 0, nth: 0 },
    );
    expect(g.state.seats[0]?.library).toHaveLength(3);
    g.expect.tapped({ name: 'Plains', zone: 'battlefield', seat: 0 }, true);
    g.expect.invariants();
  });

  test('X = 0: nothing may be found', () => {
    const g = game();
    g.act(0).cast(HATCHER.name, { x: 0, pay: true });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    expect(g.state.seats[0]?.library).toHaveLength(5);
  });
});
