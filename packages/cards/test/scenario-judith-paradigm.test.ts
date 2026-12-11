// Improvisation Capstone (the Judith deck support issue, 948), read from its real Oracle text and run by the engine at three seats: "Exile cards from the top of your library until you
// exile cards with total mana value 4 or greater. You may cast any number of spells from among them without paying their mana costs." and Paradigm (which the engine already has).
// Pins: CR 701.13 (exile), 202.3 (mana value), 608.2g and 118.9 (spells cast during resolution, without paying the mana cost), 601.2. The CR text was not available: no new rule numbers.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const CAPSTONE = real('Improvisation Capstone');
const FILLER = Array.from({ length: 12 }, () => 'Island');

describe('Improvisation Capstone', () => {
  test('reads as an exile until total mana value 4, then any number of free casts, and Paradigm', () => {
    const face = CAPSTONE.faces[0];
    expect(face?.spell?.effect).toEqual({
      kind: 'sequence',
      effects: [
        { kind: 'exileUntilFound', players: { kind: 'you' }, filter: {}, totalManaValue: 4 },
        { kind: 'castFree', objects: { kind: 'moved' }, max: 'any' },
      ],
    });
    expect(face?.abilities).toContainEqual({ kind: 'keyword', keyword: { kind: 'paradigm' } });
  });

  function board() {
    const b = scenario({ seats: 3 }).define(CAPSTONE);
    b.seat(0)
      .hand(CAPSTONE.name)
      .battlefield('Mountain', { count: 7 })
      // Island 0, Grizzly Bears 2, Lightning Bolt 1 (total 3), Grizzly Bears 2 (total 5): four cards are exiled and the rest stays.
      .library('Island', 'Grizzly Bears', 'Lightning Bolt', 'Grizzly Bears', ...FILLER);
    b.seat(1).library(...FILLER);
    b.seat(2).library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  test('exiles until the total reaches 4 and offers every spell exiled, for free, any number of them', () => {
    const g = board();
    g.act(0).cast(CAPSTONE.name, { pay: true });
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseCards');
    if (d?.kind !== 'chooseCards') return;
    // The Island is no spell: the three spells are offered, and the cards below them in the library are untouched.
    expect(d.legal).toHaveLength(3);
    expect(g.state.seats[0]?.library).toHaveLength(FILLER.length);
  });

  test('the controller may cast some and stop; the spells go on the stack together, and Paradigm exiles the Capstone', () => {
    const g = board();
    g.act(0).cast(CAPSTONE.name, { pay: true });
    g.passAll();
    const first = g.state.pending;
    if (first?.kind !== 'chooseCards') throw new Error('expected the cast question');
    expect(first.legal).toHaveLength(3);
    g.act(0).chooseCards({ name: 'Grizzly Bears', zone: 'exile', nth: 0 });
    // Asked again among the spells still there; none this time.
    const second = g.state.pending;
    if (second?.kind !== 'chooseCards') throw new Error('expected the second question');
    expect(second.legal).toHaveLength(2);
    g.act(0).choose({ kind: 'chooseCards', objects: [] });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield');
    g.expect.zone(CAPSTONE.name, 'exile');
    g.expect.invariants();
  });
});
