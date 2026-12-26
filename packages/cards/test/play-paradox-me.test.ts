// Me, the Immortal (the real card of the golden corpus): "Counters remain on Me as it moves to any zone other than a player's hand or library. You may cast this card from your graveyard by
// discarding two cards in addition to paying its other costs." Pins the rulings of 2023-10-13 (the counters stay, and are not put again) and CR 601.2b, 118.8.
import { getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real, synthetic } from './play-paradox-helpers';

const ME = real('Me, the Immortal');
const CHAFF = synthetic('SYNTHETIC Chaff', { manaCost: ['1'] });
const KILL = synthetic('SYNTHETIC Kill', {
  types: ['instant'],
  manaCost: ['R'],
  power: null,
  toughness: null,
  spell: {
    targets: [{ id: 'c', what: { kind: 'object', filter: { types: ['creature'] } } }],
    effect: { kind: 'destroy', objects: { kind: 'target', id: 'c' } },
  },
});

function game(hand: number) {
  let b = scenario({ seats: 3 });
  for (const c of [ME, CHAFF]) b = b.define(c);
  b = b
    .seat(0)
    .graveyard(ME.name)
    .hand(...Array.from({ length: hand }, () => CHAFF.name))
    .battlefield('Forest', 'Island', 'Mountain', 'Forest', 'Forest')
    .library('Forest');
  b = b.seat(1).library('Forest');
  b = b.seat(2).library('Forest');
  return b.at('precombatMain', { active: 0 }).build();
}

describe('Me, the Immortal', () => {
  test('is cast from the graveyard by discarding two cards', () => {
    const g = game(2);
    g.act(0).cast(ME.name, { pay: true });
    g.passAll();
    const me = getView(g.state, 0).battlefield.find((p) => p.name === ME.name);
    expect(me).toBeDefined();
    expect(g.state.seats[0]?.hand).toHaveLength(0);
    g.expect.invariants();
  });

  test('not with fewer than two cards to discard', () => {
    const g = game(1);
    expect(g.act(0).try.cast(ME.name).ok).toBe(false);
  });

  test('keeps its counters in the graveyard', () => {
    let b = scenario({ seats: 3 });
    for (const c of [ME, KILL]) b = b.define(c);
    b = b
      .seat(0)
      .battlefield(ME.name, { counters: { '+1/+1': 2, vigilance: 1 } })
      .battlefield('Mountain')
      .hand(KILL.name)
      .library('Forest');
    b = b.seat(1).library('Forest');
    b = b.seat(2).library('Forest');
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).cast(KILL.name, { pay: true, targets: [ME.name] });
    g.passAll();
    const id = g.state.seats[0]?.graveyard.find(
      (o) =>
        g.state.objects[o]?.card !== null && g.state.objects[o]?.counters['+1/+1'] !== undefined,
    );
    expect(id && g.state.objects[id]?.counters).toEqual({ '+1/+1': 2, vigilance: 1 });
  });
});
