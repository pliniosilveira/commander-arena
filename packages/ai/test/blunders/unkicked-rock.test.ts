// Blunder suite (issue 624), report 1346: a mana rock that gets one charge counter for each time it was
// kicked (the shape of Everflowing Chalice) was cast with no mana to kick it. It enters with no counters,
// makes no mana, and the card is gone.
//
// Convention of the blunder suite: see `abilities.test.ts`.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { playUntilPass } from './drive';

const CHALICE = 'SYNTHETIC Kicked Chalice'; // {0} artifact, Multikicker {1}: a charge counter per kick
const LIBRARY = { count: 10 } as const;

/** Seat 0 in its precombat main phase with the rock in hand and one Island, tapped or not. */
function ownMain(tapped: boolean) {
  return scenario()
    .seat(0)
    .battlefield('Island', { tapped })
    .hand(CHALICE)
    .library('Island', LIBRARY)
    .seat(1)
    .library('Island', LIBRARY)
    .at('precombatMain', { active: 0 })
    .build();
}

describe('a rock that enters with a counter for each kick', () => {
  test('no mana to kick it: it stays in hand', async () => {
    const played = await playUntilPass(ownMain(true), 0);
    expect(played.cast).toEqual([]);
  });

  test('mana for one kick: it is cast and kicked', async () => {
    // The exception: with the kicker paid it is a mana source, so holding it would be the mistake.
    const g = ownMain(false);
    const played = await playUntilPass(g, 0);
    expect(played.cast).toEqual([CHALICE]);
    const rock = g.view(0).battlefield.find((o) => o.name === CHALICE);
    expect(rock?.counters.charge).toBe(1);
  });
});
