// Cliffside Rescuer (Primal Genesis deck, issue 205, group 3), read from its real Oracle text and run by the engine at three seats: "{T}, Sacrifice this creature: Target permanent you
// control gains protection from each of your opponents until end of turn." Pins: CR 702.16k (protection from a player is protection from each object that player controls), CR 702.16b
// (no targeting by them), CR 702.16e (no blocking by their creatures, their damage prevented), CR 611.2a (until end of turn: it ends in the cleanup step, CR 514.2), CR 611.2c (the players
// are the opponents in the game as the ability resolves), and, from the ruling, an opponent that gains control of it later keeps being one of them. The engine details of the effect are
// in the engine's scenario-xx-protection-from-player-objects test.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const RESCUER = real('Cliffside Rescuer');
const BOLT = 'Lightning Bolt';
const FILLER = Array.from({ length: 14 }, () => 'Island');

/** Seat 0: the Rescuer and a Grizzly Bears (label "bears"), seats 1 and 2: a Bolt each with a Mountain and a creature. */
function board(): ScenarioGame {
  const b = scenario({ seats: 3 }).define(RESCUER);
  for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...FILLER);
  b.seat(0)
    .battlefield(RESCUER.name)
    .battlefield('Grizzly Bears', { label: 'bears' })
    .battlefield('Island');
  b.seat(1).hand(BOLT).battlefield('Mountain').battlefield('Giant Spider', { label: 'spider' });
  b.seat(2)
    .hand(BOLT)
    .battlefield('Mountain')
    .battlefield('Grizzly Bears', { label: 'their bears' });
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

/** The objects the seat's Bolt may target (the cast is cancelled). */
function boltObjects(g: ScenarioGame, seat: 1 | 2): readonly string[] {
  g.act(seat).cast(BOLT);
  const d = g.state.pending;
  if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
  const ids = (d.specs[0]?.legal ?? []).flatMap((t) => (t.kind === 'object' ? [t.id] : []));
  g.act(seat).cancel();
  return ids;
}

function activate(g: ScenarioGame): void {
  g.act(0).activate(RESCUER.name, { targets: ['bears'] });
  g.passAll();
}

describe('Cliffside Rescuer', () => {
  test('lowers to a protection of the target permanent from each opponent with no player gaining it', () => {
    const activated = RESCUER.faces[0]?.abilities.find((a) => a.kind === 'activated');
    expect(activated).toMatchObject({
      kind: 'activated',
      effect: {
        kind: 'grantProtectionFromPlayer',
        objects: { kind: 'target' },
        from: { kind: 'eachOpponent' },
        duration: 'untilEndOfTurn',
      },
    });
    expect(activated).not.toHaveProperty('effect.player');
  });

  test('the Rescuer is tapped and sacrificed as a cost', () => {
    const g = board();
    g.act(0).activate(RESCUER.name, { targets: ['bears'] });
    g.expect.zone(RESCUER.name, 'graveyard', { seat: 0 });
    g.passAll();
    g.expect.noObject(RESCUER.name, { zone: 'battlefield' });
  });

  test('neither opponent can target the permanent afterwards, while their own creatures and my other permanents stay targetable', () => {
    const g = board();
    activate(g);
    const bears = g.id('bears');
    g.act(0).pass();
    const one = boltObjects(g, 1);
    expect(one).not.toContain(bears);
    expect(one).toContain(g.id('their bears'));
    g.act(1).pass();
    expect(boltObjects(g, 2)).not.toContain(bears);
    g.expect.invariants();
  });

  test('it has no protection before the ability resolves and loses it in the cleanup step', () => {
    const before = board();
    before.act(0).pass();
    expect(boltObjects(before, 1)).toContain(before.id('bears'));
    const g = board();
    activate(g);
    g.advanceTo('precombatMain', { turn: 4 });
    expect(boltObjects(g, 1)).toContain(g.id('bears'));
  });

  test('neither opponent has a creature that can block it: no block is even asked', () => {
    const attack = (g: ScenarioGame) => {
      g.advanceTo('declareAttackers', { attack: false });
      g.act(0).declareAttackers([{ attacker: 'bears', target: { player: 1 } }]);
      g.passAll();
    };
    const plain = board();
    attack(plain);
    expect(plain.state.pending?.kind).toBe('declareBlockers');
    const g = board();
    activate(g);
    attack(g);
    expect(g.state.pending?.kind).not.toBe('declareBlockers');
  });
});
