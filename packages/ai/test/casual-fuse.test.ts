// CasualAgent with Fuse (CR 702.102a), on a real engine state built with the scenario DSL: the engine lists the cast of
// both halves as one more `castSpell` option (`fused`, no face), and the agent casts it when it can pay both halves
// and both have a target.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent } from '../src/index';
import { answerFor, expectLegal } from './casual-helpers';

const CARD = 'SYNTHETIC Flare // Rust'; // Flare {R} 2 damage to target creature; Rust {1}{W} destroy target artifact

describe('a split card with Fuse in the hand', () => {
  test('CasualAgent casts both halves when it can pay both and each has a target', async () => {
    const g = scenario()
      .seat(0)
      .hand(CARD)
      .battlefield('Mountain', 'Plains', 'Plains')
      .seat(1)
      .battlefield('Grizzly Bears')
      .battlefield('Sol Ring')
      .build();
    const action = await answerFor(g, new CasualAgent({ seed: 1 }));
    expect(action).toEqual({ kind: 'castSpell', object: g.id(CARD), fused: true });
    expectLegal(g, action);
  });

  test('without mana for both it casts one half, never the fused option', async () => {
    const g = scenario()
      .seat(0)
      .hand(CARD)
      .battlefield('Mountain')
      .seat(1)
      .battlefield('Grizzly Bears')
      .battlefield('Sol Ring')
      .build();
    const action = await answerFor(g, new CasualAgent({ seed: 1 }));
    expect(action).not.toMatchObject({ fused: true });
    expectLegal(g, action);
  });
});
