// Canoptek Wraith: "Choose a land you control. Then search your library for up to two basic land cards which have the same name as the chosen land, put them onto the battlefield tapped,
// then shuffle." Pins: CR 201.2 (the name), CR 701.23 (Search), CR 608.2c (read as the search begins). The sorcery is SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';

const SPELL = singleFace({
  name: 'SYNTHETIC Land Clone',
  manaCost: ['G'],
  types: ['sorcery'],
  colors: ['G'],
  colorIdentity: ['G'],
  oracleText: 'SYNTHETIC: choose a land you control, then search for two lands with its name.',
  abilities: [],
  spell: {
    effect: {
      kind: 'sequence',
      effects: [
        {
          kind: 'chooseObjects',
          id: 'land',
          filter: { types: ['land'], controller: 'you' },
          count: 1,
          exactly: true,
        },
        {
          kind: 'search',
          player: { kind: 'you' },
          filter: { types: ['land'], supertypes: ['basic'] },
          max: 2,
          sameNameAs: { kind: 'chosen', id: 'land' },
          destinations: [{ zone: 'battlefield', tapped: true, count: 2 }],
          reveal: false,
          shuffle: true,
        },
      ],
    },
  },
});

function game(seats: 2 | 3) {
  let b = scenario({ seats }).define(SPELL).seat(0).hand(SPELL.name).pool('G');
  b = b.battlefield('Island');
  for (const name of ['Forest', 'Island', 'Island', 'Island', 'Swamp'] as const) b.library(name);
  for (let s = 1; s < seats; s += 1) b = b.seat(s as 1 | 2);
  return b.at('precombatMain', { active: 0 }).build();
}

describe('search for cards with the same name as the chosen land', () => {
  test.each([2, 3] as const)(
    'two basic lands with the chosen name arrive tapped (%i seats)',
    (seats) => {
      const g = game(seats);
      g.act(0).cast(SPELL.name, { pay: true });
      g.passAll();
      g.act(0).choosePermanents('Island');
      g.act(0).chooseCards('Island[1]', 'Island[2]');
      g.expect.zone('Island', 'battlefield', { seat: 0, count: 3 });
      g.expect.zone('Island', 'library', { seat: 0, count: 1 });
      g.expect.zone('Forest', 'library', { seat: 0 });
      g.expect.zone('Swamp', 'library', { seat: 0 });
    },
  );

  test('a basic land with another name cannot be found', () => {
    const g = game(2);
    g.act(0).cast(SPELL.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents('Island');
    expect(() => g.act(0).chooseCards('Forest')).toThrow();
    expect(() => g.act(0).chooseCards('Swamp')).toThrow();
  });
});
