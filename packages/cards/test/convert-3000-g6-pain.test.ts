// Ranks 2,500 to 3,000, group 6: Pain for All. Real card text from the golden corpus, played through applyAction.
import { describe, expect, test } from 'vitest';
import { creature, real, settle, spell, table, zoneNames } from './convert-2500-g2-helpers';

const PAIN = real('Pain for All');
const OGRE = creature('Ogre', '', 3, 6, '{2}{R}');
const WALL = creature('Wall', '', 0, 9, '{2}{W}');
const PING = spell('Ping', '~ deals 2 damage to target creature.', '{R}');
const BLAST = spell('Blast', '~ deals 7 damage to target creature.', '{R}');
const UNSUMMON = spell('Unsummon', "Return target creature to its owner's hand.", '{U}');

const board = () =>
  table([PAIN, OGRE, WALL, PING, UNSUMMON, BLAST], (s) =>
    s
      .seat(0)
      .hand(PAIN.name, PING.name, UNSUMMON.name, BLAST.name)
      .battlefield(OGRE.name, 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Island')
      .seat(2)
      .battlefield(WALL.name),
  );

const enchant = (g: ReturnType<typeof board>) => {
  g.act(0).cast(PAIN.name, { targets: [OGRE.name], pay: true });
  for (let i = 0; i < 8 && g.state.pending?.kind === 'priority' && g.state.stack.length > 0; i += 1)
    g.act(g.state.pending.seat).pass();
};

describe('Pain for All', () => {
  test('as it enters, the enchanted creature deals damage equal to its power to another target', () => {
    const g = board();
    enchant(g);
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error(`got ${d?.kind}`);
    // "any other target" leaves out the creature that deals the damage, not the other creatures or the players.
    const offered = d.specs[0]?.legal ?? [];
    const names = offered.flatMap((t) => (t.kind === 'object' ? zoneNames(g, [t.id]) : []));
    expect(names).toEqual([WALL.name]);
    expect(offered.filter((t) => t.kind === 'player')).toHaveLength(3);
    g.act(0).chooseTargets({ player: 1 });
    settle(g);
    g.expect.life(1, 37);
    g.expect.invariants();
  });

  test('damage to the enchanted creature is dealt to each opponent by it, the creature still dying to lethal damage', () => {
    const g = board();
    enchant(g);
    g.act(0).chooseTargets(WALL.name);
    settle(g);
    g.expect.damage(WALL.name, 3);
    g.act(0).cast(PING.name, { targets: [OGRE.name], pay: true });
    settle(g);
    g.expect.life(1, 38);
    g.expect.life(2, 38);
    g.expect.life(0, 40);
  });

  test('lethal damage still triggers, dealt as the creature last was', () => {
    const g = board();
    enchant(g);
    g.act(0).chooseTargets(WALL.name);
    settle(g);
    g.act(0).cast(BLAST.name, { targets: [OGRE.name], pay: true });
    settle(g);
    g.expect.zone(OGRE.name, 'graveyard');
    g.expect.life(1, 33);
    g.expect.life(2, 33);
    g.expect.invariants();
  });

  test('the creature that left before the first ability resolves deals damage with its last power', () => {
    const g = board();
    enchant(g);
    g.act(0).chooseTargets({ player: 2 });
    g.act(0).cast(UNSUMMON.name, { targets: [OGRE.name], pay: true });
    settle(g);
    g.expect.life(2, 37);
    g.expect.invariants();
  });
});
