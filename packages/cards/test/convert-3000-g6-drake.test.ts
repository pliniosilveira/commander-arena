// Ranks 2,500 to 3,000, group 6: Gilded Drake. Real card text from the golden corpus, played through applyAction.
import { getView } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { creature, real, settle, spell, table, zoneNames } from './convert-2500-g2-helpers';

const DRAKE = real('Gilded Drake');
const OGRE = creature('Ogre', '', 3, 6, '{2}{R}');
const BOLT = spell('Bolt', '~ deals 7 damage to target creature.', '{R}', 'Instant');
const HEXPROOF = spell(
  'Veil',
  'Target creature gains hexproof until end of turn.',
  '{G}',
  'Instant',
);

const board = (opposing = true) =>
  table([DRAKE, OGRE, BOLT, HEXPROOF], (s) => {
    s.seat(0).hand(DRAKE.name, BOLT.name).battlefield('Island', 'Island', 'Mountain');
    s.seat(2).hand(HEXPROOF.name);
    if (opposing) s.seat(2).battlefield(OGRE.name, 'Forest');
    else s.seat(2).battlefield('Forest');
    return s.seat(0);
  });

/** Casts the Drake and passes until its trigger asks for a target or is on the stack. */
function cast(g: ReturnType<typeof board>) {
  g.act(0).cast(DRAKE.name, { pay: true });
  for (
    let i = 0;
    i < 6 && g.state.pending?.kind === 'priority' && g.state.stack.length > 0;
    i += 1
  ) {
    if (g.state.battlefield.some((id) => zoneNames(g, [id])[0] === DRAKE.name)) break;
    g.act(g.state.pending.seat).pass();
  }
}

function controller(g: ReturnType<typeof board>, name: string) {
  return getView(g.state, 0).battlefield.find((o) => zoneNames(g, [o.id])[0] === name)?.controller;
}

describe('Gilded Drake', () => {
  test('exchanges control with the creature of an opponent and stays', () => {
    const g = board();
    cast(g);
    g.act(0).chooseTargets(OGRE.name);
    settle(g);
    expect(controller(g, OGRE.name)).toBe(0);
    expect(controller(g, DRAKE.name)).toBe(2);
    g.expect.invariants();
  });

  test('with no creature to take, it is sacrificed', () => {
    const g = board(false);
    cast(g);
    settle(g);
    if (g.state.pending?.kind === 'targets') g.act(0).chooseTargets();
    settle(g);
    g.expect.zone(DRAKE.name, 'graveyard');
    g.expect.invariants();
  });

  test('choosing no creature sacrifices it', () => {
    const g = board();
    cast(g);
    g.act(0).chooseTargets();
    settle(g);
    g.expect.zone(DRAKE.name, 'graveyard');
  });

  test('a target that is gone or became illegal still lets the ability resolve: the Drake is sacrificed', () => {
    for (const gone of [true, false]) {
      const g = board();
      cast(g);
      g.act(0).chooseTargets(OGRE.name);
      if (gone) g.act(0).cast(BOLT.name, { targets: [OGRE.name], pay: true });
      else {
        g.act(0).pass();
        g.act(1).pass();
        g.act(2).cast(HEXPROOF.name, { targets: [OGRE.name], pay: true });
      }
      settle(g);
      g.expect.zone(DRAKE.name, 'graveyard');
      if (!gone) expect(controller(g, OGRE.name)).toBe(2);
      g.expect.invariants();
    }
  });
});
