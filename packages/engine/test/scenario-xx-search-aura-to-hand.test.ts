// "Search your library for an Aura card, reveal it, put it into your hand, then shuffle." (Heliod Pilgrim; CR 701.23, 303.4f).
// Pins: an Aura found for the hand goes to the hand. Only an Aura put onto the battlefield chooses what it enchants as it enters (CR 303.4f), so the search must not
// turn a move to the hand into an entry onto the battlefield. Cards are SYNTHETIC (this file) plus the real Plains.
import { describe, expect, test } from 'vitest';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const TUTOR = 'SYNTHETIC Aura Tutor';
const AURA = 'SYNTHETIC Test Aura';
const FILLER = Array.from({ length: 6 }, () => 'Plains');

const tutor = singleFaceCard({
  name: TUTOR,
  manaCost: ['1', 'W'],
  types: ['sorcery'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText:
    'Search your library for an Aura card, reveal it, put it into your hand, then shuffle.',
  spell: {
    effect: {
      kind: 'search',
      player: { kind: 'you' },
      filter: { subtypes: ['Aura'] },
      max: 1,
      destinations: [{ zone: 'hand', count: 1 }],
      reveal: true,
      shuffle: true,
    },
  },
});

const aura = singleFaceCard({
  name: AURA,
  manaCost: ['1', 'W'],
  types: ['enchantment'],
  subtypes: ['Aura'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'Enchant creature',
  abilities: [{ kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } }],
});

describe('search for an Aura card, put it into your hand (CR 701.23)', () => {
  test('the Aura goes to the hand, not onto the battlefield', () => {
    const g = scenario()
      .define(tutor)
      .define(aura)
      .seat(0)
      .hand(TUTOR)
      .battlefield('Plains', { count: 2 })
      .battlefield('Grizzly Bears')
      .library(AURA, { label: 'aura' })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(TUTOR, { pay: true });
    g.passAll();
    g.act(0).chooseCards('aura');
    expect(g.state.pending?.kind).not.toBe('choosePermanent');
    g.expect.zone(AURA, 'hand', { seat: 0 });
    g.expect.invariants();
  });
});
