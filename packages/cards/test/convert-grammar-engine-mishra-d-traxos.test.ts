// Mishra's Burnished Banner deck, group D: Traxos, Scourge of Kroog.
// "Traxos enters tapped and doesn't untap during your untap step." (CR 614.1d, 502.3) is one sentence that states two abilities: the replacement effect and the static ability.
// "Whenever you cast a historic spell, untap Traxos." (CR 700.6) is the way it untaps.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const TRAXOS = real('Traxos, Scourge of Kroog');
const LIB = ['Forest', 'Forest', 'Forest'];

describe('Traxos, Scourge of Kroog', () => {
  test('is read as two abilities of its own: entering tapped, and not untapping', () => {
    const kinds = TRAXOS.faces[0]?.abilities.map((a) => a.kind);
    expect(kinds).toEqual(['keyword', 'replacement', 'static', 'triggered']);
  });
});

describe('Traxos, Scourge of Kroog: play', () => {
  test('it enters tapped', () => {
    const g = scenario()
      .define(TRAXOS)
      .seat(0)
      .library(...LIB)
      .hand(TRAXOS.name)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain')
      .seat(1)
      .library(...LIB)
      .build();
    g.act(0).cast(TRAXOS.name).pay();
    g.passAll();
    g.expect.zone(TRAXOS.name, 'battlefield', { seat: 0 });
    g.expect.tapped(TRAXOS.name, true);
    g.expect.invariants();
  });

  test('it does not untap during its controller untap step', () => {
    const g = scenario()
      .define(TRAXOS)
      .seat(0)
      .library(...LIB)
      .battlefield(TRAXOS.name, { tapped: true })
      .seat(1)
      .library(...LIB)
      .at('end', { active: 1, turn: 1 })
      .build();
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.tapped(TRAXOS.name, true);
    g.expect.invariants();
  });

  test('casting a historic spell untaps it', () => {
    const g = scenario()
      .define(TRAXOS)
      .seat(0)
      .library(...LIB)
      .hand('Sol Ring')
      .battlefield(TRAXOS.name, { tapped: true })
      .battlefield('Mountain')
      .seat(1)
      .library(...LIB)
      .build();
    g.act(0).cast('Sol Ring').pay();
    g.passAll();
    g.expect.tapped(TRAXOS.name, false);
    g.expect.invariants();
  });

  test('casting a spell that is not historic leaves it tapped', () => {
    const g = scenario()
      .define(TRAXOS)
      .seat(0)
      .library(...LIB)
      .hand('Divination')
      .battlefield(TRAXOS.name, { tapped: true })
      .battlefield('Island', 'Island', 'Island')
      .seat(1)
      .library(...LIB)
      .build();
    g.act(0).cast('Divination').pay();
    g.passAll();
    g.expect.tapped(TRAXOS.name, true);
    g.expect.invariants();
  });
});
