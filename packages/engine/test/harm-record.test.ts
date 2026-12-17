// The harm record (issue 624, `rules/harm.ts`): what each player did to each other player, read from the events of every action and shown in the
// view. Damage goes to the controller of its source (CR 120.1); a removal, a discard, to the controller of the resolving spell (CR 608.2).
import { describe, expect, test } from 'vitest';
import { getView } from '../src/index';
import { scenario } from '../src/testing/index';

const harmOf = (g: { state: Parameters<typeof getView>[0] }, to: number, by: number) =>
  getView(g.state, to).harm?.[`${to}:${by}`];

describe('the harm record', () => {
  test('burn to a player counts as damage by its caster', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .seat(1)
      .seat(2)
      .build();
    g.act(0).cast('Lightning Bolt', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    expect(harmOf(g, 1, 0)).toEqual({ damage: 3, removed: 0, discarded: 0 });
    expect(harmOf(g, 2, 0)).toBeUndefined();
  });

  test('a creature destroyed by an opponent’s spell counts as removed', () => {
    const g = scenario()
      .seat(0)
      .battlefield('Grizzly Bears')
      .seat(1)
      .hand('Murder')
      .battlefield('Swamp', { count: 3 })
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast('Murder', { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    expect(harmOf(g, 0, 1)).toEqual({ damage: 0, removed: 1, discarded: 0 });
  });

  test('a discard made by an opponent’s spell counts; nothing is recorded against oneself', () => {
    const g = scenario()
      .seat(0)
      .hand('SYNTHETIC Mind Nibble')
      .battlefield('Swamp')
      .seat(1)
      .hand('Island')
      .build();
    g.act(0).cast('SYNTHETIC Mind Nibble', { pay: true });
    g.passAll();
    expect(harmOf(g, 1, 0)).toEqual({ damage: 0, removed: 0, discarded: 1 });
    expect(harmOf(g, 0, 0)).toBeUndefined();
  });

  test('combat damage to the player and to a blocker is the attacker’s', () => {
    const g = scenario()
      .seat(0)
      .battlefield('SYNTHETIC Vanilla 3/3', { count: 2 })
      .library('Island', { count: 3 })
      .seat(1)
      .battlefield('SYNTHETIC Vanilla 2/2')
      .library('Island', { count: 3 })
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(['SYNTHETIC Vanilla 3/3[0]', 'SYNTHETIC Vanilla 3/3[1]']);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([
      { blocker: 'SYNTHETIC Vanilla 2/2', attacker: 'SYNTHETIC Vanilla 3/3[0]' },
    ]);
    g.advanceTo('postcombatMain');
    // 3 to the player, 3 to the blocker; the blocker dying of it is that damage, not a removal of its own.
    expect(harmOf(g, 1, 0)).toEqual({ damage: 6, removed: 0, discarded: 0 });
    expect(harmOf(g, 0, 1)).toEqual({ damage: 2, removed: 0, discarded: 0 });
  });
});
