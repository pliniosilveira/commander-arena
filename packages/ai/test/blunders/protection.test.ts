// Blunder suite (issue 624), protection: the HeuristicAgent (seat 0) holds a protection instant or a creature
// that protects the others, and the opponent (seat 1) casts a board wipe or a removal spell. The protection
// answers a wipe that would take what the agent's board is worth, a modal instant answers removal with its
// protect mode, and nothing is spent when the wipe misses the agent's creatures or they are worth little.
//
// Convention of the blunder suite: see sacrifice.test.ts. Each case is a blunder in its own position.
import type { Action } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { blunderAgent, nameOf, playUntilPass } from './drive';
import { BIG_WRATH, MASS_SHIELD, SELFLESS, STANCE, VANISH, WRATH } from './protect-cards';

const COMMANDER = 'Isamaru, Hound of Konda'; // 2/2
const BEARS = 'Grizzly Bears'; // 2/2
const V1 = 'SYNTHETIC Vanilla 1/1';
const V3 = 'SYNTHETIC Vanilla 3/3';
const V5 = 'SYNTHETIC Vanilla 5/5';
const LIBRARY = { count: 10 } as const;

const casts = (actions: readonly Action[]): string[] =>
  actions.flatMap((a) => (a.kind === 'castSpell' ? [a.object] : []));

describe('a board wipe is answered with the protection in hand', () => {
  test('Destroy all creatures against the commander and two creatures: the mass shield is cast in response', async () => {
    // Wrong to pass here: the wipe takes the commander and two creatures, and the shield in hand keeps all three.
    const g = scenario()
      .define(WRATH)
      .define(MASS_SHIELD)
      .seat(0)
      .hand(MASS_SHIELD.name)
      .battlefield('Plains', { count: 2 })
      .battlefield(COMMANDER, { commander: true })
      .battlefield(BEARS, V3)
      .library('Plains', LIBRARY)
      .seat(1)
      .hand(WRATH.name)
      .battlefield('Plains', { count: 4 })
      .battlefield(V3)
      .library('Plains', LIBRARY)
      .at('precombatMain', { active: 1 })
      .build();
    const shield = g.id(MASS_SHIELD.name);
    g.act(1).cast(WRATH.name).pay();
    g.act(1).pass();
    const { actions } = await playUntilPass(g, 0, blunderAgent(), 6);
    expect(casts(actions)).toEqual([shield]);
  });

  test('Destroy all creatures against a phase-out instant: the commander and the creatures phase out', async () => {
    // Wrong to pass here: phasing out keeps the commander and both creatures through the wipe.
    const g = scenario()
      .define(WRATH)
      .define(VANISH)
      .seat(0)
      .hand(VANISH.name)
      .battlefield('Plains', { count: 3 })
      .battlefield(COMMANDER, { commander: true })
      .battlefield(BEARS, V3)
      .library('Plains', LIBRARY)
      .seat(1)
      .hand(WRATH.name)
      .battlefield('Plains', { count: 4 })
      .battlefield(V3)
      .library('Plains', LIBRARY)
      .at('precombatMain', { active: 1 })
      .build();
    const veil = g.id(VANISH.name);
    const mine = [g.id(COMMANDER), g.id(BEARS)];
    g.act(1).cast(WRATH.name).pay();
    g.act(1).pass();
    const { actions } = await playUntilPass(g, 0, blunderAgent(), 6);
    expect(casts(actions)).toEqual([veil]);
    const aimed = actions.flatMap((a) =>
      a.kind === 'chooseTargets'
        ? a.targets.flatMap((t) => (t.kind === 'object' ? [t.id] : []))
        : [],
    );
    expect(aimed).toEqual(expect.arrayContaining(mine));
  });

  test('Destroy all creatures against a creature that sacrifices itself to protect the others: it is sacrificed', async () => {
    // Wrong to pass here: the 1/1 dies in the wipe anyway, and its sacrifice keeps the commander and two creatures.
    const g = scenario()
      .define(WRATH)
      .define(SELFLESS)
      .seat(0)
      .battlefield(SELFLESS.name)
      .battlefield(COMMANDER, { commander: true })
      .battlefield(BEARS, V3)
      .library('Plains', LIBRARY)
      .seat(1)
      .hand(WRATH.name)
      .battlefield('Plains', { count: 4 })
      .battlefield(V3)
      .library('Plains', LIBRARY)
      .at('precombatMain', { active: 1 })
      .build();
    const warden = g.id(SELFLESS.name);
    g.act(1).cast(WRATH.name).pay();
    g.act(1).pass();
    const { actions } = await playUntilPass(g, 0, blunderAgent(), 6);
    expect(actions[0]).toMatchObject({ kind: 'activate', object: warden });
  });
});

describe('a modal instant protects with its protect mode', () => {
  test('Murder on the commander: the modal instant is cast with its indestructible mode, on the commander', async () => {
    // Wrong to pass here (or to kill the 5/5 with the other mode): the commander dies, and the protect mode saves it.
    const g = scenario()
      .define(STANCE)
      .seat(0)
      .hand(STANCE.name)
      .battlefield('Plains', { count: 2 })
      .battlefield(COMMANDER, { commander: true })
      .library('Plains', LIBRARY)
      .seat(1)
      .hand('Murder')
      .battlefield('Swamp', { count: 3 })
      .battlefield(V5)
      .library('Swamp', LIBRARY)
      .at('precombatMain', { active: 1 })
      .build();
    const stance = g.id(STANCE.name);
    const commander = g.id(COMMANDER);
    g.act(1).cast('Murder').targets([commander]).pay();
    g.act(1).pass();
    const { actions } = await playUntilPass(g, 0, blunderAgent(), 6);
    expect(casts(actions)).toEqual([stance]);
    expect(actions).toContainEqual({ kind: 'chooseModes', modes: [0] });
    expect(actions).toContainEqual({
      kind: 'chooseTargets',
      targets: [expect.objectContaining({ kind: 'object', id: commander })],
    });
    expect(g.state.objects[commander]?.zone).toBe('battlefield');
    expect(nameOf(g, commander)).toBe(COMMANDER);
  });
});

describe('protection is kept when it saves nothing', () => {
  test('a wipe of the creatures with power 4 or greater, the agent has none: the shield is held', async () => {
    // Wrong to cast here: the wipe takes only the opponent's 5/5, and the shield would be wasted.
    const g = scenario()
      .define(BIG_WRATH)
      .define(MASS_SHIELD)
      .seat(0)
      .hand(MASS_SHIELD.name)
      .battlefield('Plains', { count: 2 })
      .battlefield(COMMANDER, { commander: true })
      .battlefield(BEARS)
      .library('Plains', LIBRARY)
      .seat(1)
      .hand(BIG_WRATH.name)
      .battlefield('Plains', { count: 4 })
      .battlefield(V5)
      .library('Plains', LIBRARY)
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(BIG_WRATH.name).pay();
    g.act(1).pass();
    const { actions } = await playUntilPass(g, 0, blunderAgent(), 6);
    expect(casts(actions)).toEqual([]);
  });

  test('a wipe against a lone 1/1: the shield is held', async () => {
    // Wrong to cast here: a 1/1 is not worth a card that could save a real board later.
    const g = scenario()
      .define(WRATH)
      .define(MASS_SHIELD)
      .seat(0)
      .hand(MASS_SHIELD.name)
      .battlefield('Plains', { count: 2 })
      .battlefield(V1)
      .library('Plains', LIBRARY)
      .seat(1)
      .hand(WRATH.name)
      .battlefield('Plains', { count: 4 })
      .battlefield(V3)
      .library('Plains', LIBRARY)
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(WRATH.name).pay();
    g.act(1).pass();
    const { actions } = await playUntilPass(g, 0, blunderAgent(), 6);
    expect(casts(actions)).toEqual([]);
  });
});
