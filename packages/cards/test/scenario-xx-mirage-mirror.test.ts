// Tricky Terrain deck (issue 117), Mirage Mirror read from its real Oracle text and run by the engine at three seats.
// "{2}: ~ becomes a copy of target artifact, creature, enchantment, or land until end of turn."
// Pins: CR 707.2 (copiable values), CR 613.2a (a layer 1 effect), CR 611.2 and 514.2 (until end of turn), CR 115.1 (the target is any artifact, creature, enchantment or land of
// any player), the rulings of the card (a second copy overwrites the first; it is the printed values, not the effects on the target).
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const MIRROR = real('Mirage Mirror');
const BEARS = 'Grizzly Bears';
const FILLER = Array.from({ length: 14 }, () => 'Island');

function board(extra: (b: ReturnType<typeof scenario>) => void, seats = 2): ScenarioGame {
  const b = scenario({ seats }).define(MIRROR);
  for (let seat = 0; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
  b.seat(0).battlefield(MIRROR.name).battlefield('Island', { count: 4 });
  extra(b);
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

const mirror = { name: MIRROR.name, seat: 0 };

describe('Mirage Mirror', () => {
  test('the lowering is a becomeCopy of itself until end of turn, and the card is valid', () => {
    expect(validateCard(MIRROR)).toEqual([]);
    const ability = MIRROR.faces[0]?.abilities.find((a) => a.kind === 'activated');
    expect(JSON.stringify(ability)).toContain('"kind":"becomeCopy"');
    expect(JSON.stringify(ability)).toContain('"duration":"untilEndOfTurn"');
  });

  test('it becomes a copy of a creature of the third player, until end of turn', () => {
    const g = board((b) => {
      b.seat(2).battlefield(BEARS, { label: 'bears' });
    }, 3);
    g.act(0).activate(MIRROR.name, { targets: ['bears'], pay: true });
    g.passAll();
    g.expect.derived({ name: BEARS, seat: 0 }, { types: ['creature'], subtypes: ['Bear'] });
    g.expect.pt({ name: BEARS, seat: 0 }, 2, 2);
    g.advanceTo('cleanup');
    g.expect.derived(mirror, { types: ['artifact'], subtypes: [] });
    g.expect.invariants();
  });

  test('a land may be targeted', () => {
    const g = board((b) => {
      b.seat(1).battlefield('Mountain', { label: 'land' });
    });
    g.act(0).activate(MIRROR.name, { targets: ['land'], pay: true });
    g.passAll();
    g.expect.derived({ name: 'Mountain', seat: 0 }, { types: ['land'], subtypes: ['Mountain'] });
  });

  test('activated twice in response to itself, the one that resolves last wins (the first activated)', () => {
    const g = board((b) => {
      b.seat(1).battlefield(BEARS, { label: 'bears' });
      b.seat(1).battlefield('Mountain', { label: 'land' });
    });
    g.act(0).activate(MIRROR.name, { targets: ['bears'], pay: true });
    g.act(0).activate(MIRROR.name, { targets: ['land'], pay: true });
    g.passAll();
    g.expect.derived({ name: BEARS, seat: 0 }, { types: ['creature'], subtypes: ['Bear'] });
  });
});
