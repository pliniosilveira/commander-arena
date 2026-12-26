// Osgood, Operation Double (the real card of the golden corpus): "When you cast this spell, create a token that's a copy of it, except it isn't legendary. {T}: Add {C}. Spend this mana only
// to cast an artifact spell or activate an ability of an artifact. Paradox — Whenever you cast a spell from anywhere other than your hand, investigate." Pins CR 707.2, 707.9b (the token takes
// the spell's copiable values), 111.4 and 106.6.
import { getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real, synthetic } from './play-paradox-helpers';

const OSGOOD = real('Osgood, Operation Double');
const COUNTER = synthetic('SYNTHETIC Counter', {
  types: ['instant'],
  manaCost: ['U'],
  power: null,
  toughness: null,
  spell: {
    targets: [{ id: 'c', what: { kind: 'object', filter: { stackKind: 'spell', zone: 'stack' } } }],
    effect: { kind: 'counter', objects: { kind: 'target', id: 'c' } },
  },
});

function game() {
  let b = scenario({ seats: 3 });
  for (const c of [OSGOOD, COUNTER]) b = b.define(c);
  b = b
    .seat(0)
    .battlefield('Island', 'Island', 'Island', 'Island')
    .hand(OSGOOD.name)
    .library('Forest');
  b = b.seat(1).battlefield('Island').hand(COUNTER.name).library('Forest');
  b = b.seat(2).library('Forest');
  return b.at('precombatMain', { active: 0 }).build();
}

const named = (g: ReturnType<typeof game>) =>
  getView(g.state, 0).battlefield.filter((p) => p.name === OSGOOD.name);

describe('Osgood', () => {
  test('casting it makes a nonlegendary copy first, and both stay', () => {
    const g = game();
    g.act(0).cast(OSGOOD.name, { pay: true });
    g.passAll();
    expect(named(g)).toHaveLength(2);
    expect(g.state.battlefield.filter((id) => g.state.objects[id]?.token !== null)).toHaveLength(1);
    g.expect.invariants();
  });

  test('the token is made even if the spell is countered in response to the trigger', () => {
    const g = game();
    g.act(0).cast(OSGOOD.name, { pay: true });
    g.act(0).pass();
    g.act(1).cast(COUNTER.name, { pay: true, targets: [OSGOOD.name] });
    g.passAll();
    expect(named(g)).toHaveLength(1);
    g.expect.zone(OSGOOD.name, 'graveyard');
  });
});
