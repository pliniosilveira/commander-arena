// The Twelfth Doctor (the real card of the golden corpus): "The first spell you cast from anywhere other than your hand each turn has demonstrate. Whenever you copy a spell, put a +1/+1
// counter on The Twelfth Doctor." Pins CR 702.144a, 601.2i and 707.10.
import { getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real, synthetic } from './play-paradox-helpers';

const DOCTOR = real('The Twelfth Doctor');
const BOLT = synthetic('SYNTHETIC Shock', {
  types: ['instant'],
  manaCost: ['R'],
  power: null,
  toughness: null,
  spell: {
    targets: [{ id: 'p', what: { kind: 'player', filter: 'any' } }],
    effect: { kind: 'dealDamage', amount: 2, to: { kind: 'target', id: 'p' } },
  },
  abilities: [
    {
      kind: 'keyword',
      keyword: { kind: 'flashback', cost: [{ kind: 'mana', symbols: ['R'] }] },
    },
  ],
} as never);

describe('The Twelfth Doctor', () => {
  test('gives demonstrate to the first spell cast from elsewhere, not from the hand', () => {
    let b = scenario({ seats: 3 });
    for (const c of [DOCTOR, BOLT]) b = b.define(c);
    b = b
      .seat(0)
      .battlefield(DOCTOR.name, 'Mountain', 'Mountain')
      .hand(BOLT.name)
      .graveyard(BOLT.name)
      .library('Forest');
    b = b.seat(1).library('Forest');
    b = b.seat(2).library('Forest');
    const g = b.at('precombatMain', { active: 0 }).build();
    const doctor = () =>
      getView(g.state, 0).battlefield.find((p) => p.name === DOCTOR.name)?.counters['+1/+1'];
    g.act(0).cast({ name: BOLT.name, zone: 'hand' }, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    expect(doctor()).toBeUndefined();
    g.act(0).cast(
      { name: BOLT.name, zone: 'graveyard', nth: 0 },
      { alternative: 'flashback', pay: true, targets: [{ player: 1 }] },
    );
    g.passAll();
    g.act(0).accept();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.passAll();
    g.act(0).chooseOption('seat:1');
    g.passAll();
    g.act(1).chooseTargets({ player: 2 });
    g.passAll();
    expect([g.state.pending?.kind, doctor()]).toEqual(['priority', 1]);
  });
});
